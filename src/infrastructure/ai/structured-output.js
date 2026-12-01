import { AiInvalidResponseError } from "./errors.js";

const TYPE_CHECKS = {
  object: (value) => value !== null && typeof value === "object" && !Array.isArray(value),
  array: (value) => Array.isArray(value),
  string: (value) => typeof value === "string",
  number: (value) => typeof value === "number" && Number.isFinite(value),
  integer: (value) => Number.isInteger(value),
  boolean: (value) => typeof value === "boolean",
  null: (value) => value === null,
};

const GEMINI_SCHEMA_KEYS = [
  "type",
  "description",
  "nullable",
  "enum",
  "items",
  "properties",
  "required",
  "format",
];

function joinPath(path, key) {
  return path ? `${path}.${key}` : key;
}

function describeType(type) {
  return Array.isArray(type) ? type.join(" or ") : type;
}

function matchesType(value, type) {
  if (type === undefined) {
    return true;
  }

  if (Array.isArray(type)) {
    return type.some((entry) => matchesType(value, entry));
  }

  const check = TYPE_CHECKS[type];

  if (!check) {
    throw new AiInvalidResponseError(`AI schema used an unsupported type "${type}".`);
  }

  return check(value);
}

function fail(path, reason) {
  const location = path ? ` at ${path}` : "";
  throw new AiInvalidResponseError(`AI response ${reason}${location}.`);
}

function validateValue(value, schema, path) {
  if (!schema || typeof schema !== "object") {
    return;
  }

  if (value === null && schema.nullable === true) {
    return;
  }

  if (!matchesType(value, schema.type)) {
    fail(path, `expected ${describeType(schema.type)} but received ${Array.isArray(value) ? "array" : value === null ? "null" : typeof value}`);
  }

  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    fail(path, "value was not one of the allowed options");
  }

  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      fail(path, `was shorter than ${schema.minLength} characters`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      fail(path, `was longer than ${schema.maxLength} characters`);
    }
  }

  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) {
      fail(path, `was lower than ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      fail(path, `was higher than ${schema.maximum}`);
    }
  }

  if (Array.isArray(value)) {
    if (schema.items) {
      value.forEach((item, index) => validateValue(item, schema.items, `${path}[${index}]`));
    }
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      fail(path, `had fewer than ${schema.minItems} items`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      fail(path, `had more than ${schema.maxItems} items`);
    }
    return;
  }

  if (value !== null && typeof value === "object") {
    const required = Array.isArray(schema.required) ? schema.required : [];

    for (const key of required) {
      if (!(key in value)) {
        fail(joinPath(path, key), "was missing a required property");
      }
    }

    if (schema.properties) {
      for (const [key, propertySchema] of Object.entries(schema.properties)) {
        if (key in value) {
          validateValue(value[key], propertySchema, joinPath(path, key));
        }
      }

      if (schema.additionalProperties === false) {
        for (const key of Object.keys(value)) {
          if (!(key in schema.properties)) {
            fail(joinPath(path, key), "contained an unexpected property");
          }
        }
      }
    }
  }
}

export function validateStructuredValue(value, schema) {
  validateValue(value, schema, "");
  return value;
}

export function parseStructuredOutput(text, schema) {
  if (typeof text !== "string" || text.trim().length === 0) {
    throw new AiInvalidResponseError("AI response was empty.");
  }

  let value;

  try {
    value = JSON.parse(text);
  } catch {
    throw new AiInvalidResponseError("AI response was not valid JSON.");
  }

  validateStructuredValue(value, schema);

  return value;
}

export function toGeminiSchema(schema) {
  if (!schema || typeof schema !== "object") {
    return schema;
  }

  const geminiSchema = {};

  for (const key of GEMINI_SCHEMA_KEYS) {
    if (!(key in schema)) {
      continue;
    }

    if (key === "properties") {
      geminiSchema.properties = Object.fromEntries(
        Object.entries(schema.properties).map(([name, propertySchema]) => [
          name,
          toGeminiSchema(propertySchema),
        ]),
      );
    } else if (key === "items") {
      geminiSchema.items = toGeminiSchema(schema.items);
    } else {
      geminiSchema[key] = schema[key];
    }
  }

  return geminiSchema;
}
