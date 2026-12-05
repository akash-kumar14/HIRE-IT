"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  BUTTON_CLASS,
  CARD_CLASS,
  FormError,
  FormNotice,
  INPUT_CLASS,
  LABEL_CLASS,
} from "@/components/auth/form-ui.js";
import { postJson } from "@/lib/ui/auth-forms.js";
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_DOCUMENT_TYPE_LENGTH,
  MAX_NAME_LENGTH,
  MAX_SLUG_LENGTH,
  buildCategoryPayload,
  buildSkillPayload,
  buildVerificationRequirementPayload,
} from "@/lib/ui/admin-catalog-form.js";

const FORM_CLASS = "grid gap-4";
const CHECKBOX_CLASS = "mt-1 h-4 w-4 accent-brand";

const CATEGORY_INITIAL = {
  name: "",
  slug: "",
  description: "",
  sortOrder: "",
  isActive: true,
};

const SKILL_INITIAL = {
  categoryId: "",
  name: "",
  slug: "",
  description: "",
  isActive: true,
};

const REQUIREMENT_INITIAL = {
  categoryId: "",
  name: "",
  description: "",
  documentType: "",
  isRequired: true,
  validityMonths: "",
};

function useCatalogForm(endpoint, buildPayload, initialValues, successMessage) {
  const router = useRouter();
  const [values, setValues] = useState(initialValues);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    setPending(true);

    try {
      await postJson(endpoint, buildPayload(values));
      setValues(initialValues);
      setNotice(successMessage);
      router.refresh();
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setPending(false);
    }
  }

  function setValue(field) {
    return (event) => {
      const value =
        event.target.type === "checkbox" ? event.target.checked : event.target.value;

      setValues((current) => ({ ...current, [field]: value }));
    };
  }

  return { values, setValue, handleSubmit, error, notice, pending };
}

function Field({ id, label, children }) {
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>
        {label}
      </label>
      {children}
    </div>
  );
}

function TextField({ id, label, value, onChange, required = false, maxLength, type = "text" }) {
  return (
    <Field id={id} label={label}>
      <input
        id={id}
        type={type}
        required={required}
        maxLength={maxLength}
        value={value}
        onChange={onChange}
        className={INPUT_CLASS}
      />
    </Field>
  );
}

function TextAreaField({ id, label, value, onChange, maxLength }) {
  return (
    <Field id={id} label={label}>
      <textarea
        id={id}
        rows={3}
        maxLength={maxLength}
        value={value}
        onChange={onChange}
        className={INPUT_CLASS}
      />
    </Field>
  );
}

function CheckboxField({ id, label, checked, onChange }) {
  return (
    <div className="flex items-center gap-2">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className={CHECKBOX_CLASS}
      />
      <label htmlFor={id} className={LABEL_CLASS}>
        {label}
      </label>
    </div>
  );
}

function CategorySelect({ id, categories, value, onChange }) {
  return (
    <Field id={id} label="Category">
      <select id={id} required value={value} onChange={onChange} className={INPUT_CLASS}>
        <option value="">Choose a category</option>
        {categories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function CategoryForm() {
  const form = useCatalogForm(
    "/api/v1/admin/categories",
    buildCategoryPayload,
    CATEGORY_INITIAL,
    "Category created.",
  );

  return (
    <section className={CARD_CLASS}>
      <h2 className="text-xl font-semibold">Create category</h2>
      <p className="mt-1 text-sm text-ink-muted">
        Group skills and verification requirements under a service category.
      </p>
      <form onSubmit={form.handleSubmit} className={`mt-6 ${FORM_CLASS}`}>
        <FormError message={form.error} />
        <FormNotice>{form.notice}</FormNotice>
        <TextField
          id="category-name"
          label="Name"
          required
          maxLength={MAX_NAME_LENGTH}
          value={form.values.name}
          onChange={form.setValue("name")}
        />
        <TextField
          id="category-slug"
          label="Slug"
          required
          maxLength={MAX_SLUG_LENGTH}
          value={form.values.slug}
          onChange={form.setValue("slug")}
        />
        <TextAreaField
          id="category-description"
          label="Description (optional)"
          maxLength={MAX_DESCRIPTION_LENGTH}
          value={form.values.description}
          onChange={form.setValue("description")}
        />
        <TextField
          id="category-sort-order"
          label="Sort order (optional)"
          type="number"
          value={form.values.sortOrder}
          onChange={form.setValue("sortOrder")}
        />
        <CheckboxField
          id="category-is-active"
          label="Active"
          checked={form.values.isActive}
          onChange={form.setValue("isActive")}
        />
        <button type="submit" disabled={form.pending} className={BUTTON_CLASS}>
          {form.pending ? "Creating..." : "Create category"}
        </button>
      </form>
    </section>
  );
}

export function SkillForm({ categories = [] }) {
  const form = useCatalogForm(
    "/api/v1/admin/skills",
    buildSkillPayload,
    SKILL_INITIAL,
    "Skill created.",
  );

  return (
    <section className={CARD_CLASS}>
      <h2 className="text-xl font-semibold">Create skill</h2>
      <p className="mt-1 text-sm text-ink-muted">
        Add a selectable skill to an active category.
      </p>
      <form onSubmit={form.handleSubmit} className={`mt-6 ${FORM_CLASS}`}>
        <FormError message={form.error} />
        <FormNotice>{form.notice}</FormNotice>
        <CategorySelect
          id="skill-category"
          categories={categories}
          value={form.values.categoryId}
          onChange={form.setValue("categoryId")}
        />
        <TextField
          id="skill-name"
          label="Name"
          required
          maxLength={MAX_NAME_LENGTH}
          value={form.values.name}
          onChange={form.setValue("name")}
        />
        <TextField
          id="skill-slug"
          label="Slug"
          required
          maxLength={MAX_SLUG_LENGTH}
          value={form.values.slug}
          onChange={form.setValue("slug")}
        />
        <TextAreaField
          id="skill-description"
          label="Description (optional)"
          maxLength={MAX_DESCRIPTION_LENGTH}
          value={form.values.description}
          onChange={form.setValue("description")}
        />
        <CheckboxField
          id="skill-is-active"
          label="Active"
          checked={form.values.isActive}
          onChange={form.setValue("isActive")}
        />
        <button type="submit" disabled={form.pending} className={BUTTON_CLASS}>
          {form.pending ? "Creating..." : "Create skill"}
        </button>
      </form>
    </section>
  );
}

export function VerificationRequirementForm({ categories = [] }) {
  const form = useCatalogForm(
    "/api/v1/admin/verification-requirements",
    buildVerificationRequirementPayload,
    REQUIREMENT_INITIAL,
    "Verification requirement created.",
  );

  return (
    <section className={CARD_CLASS}>
      <h2 className="text-xl font-semibold">Create verification requirement</h2>
      <p className="mt-1 text-sm text-ink-muted">
        Define the document a provider must supply for a category.
      </p>
      <form onSubmit={form.handleSubmit} className={`mt-6 ${FORM_CLASS}`}>
        <FormError message={form.error} />
        <FormNotice>{form.notice}</FormNotice>
        <CategorySelect
          id="requirement-category"
          categories={categories}
          value={form.values.categoryId}
          onChange={form.setValue("categoryId")}
        />
        <TextField
          id="requirement-name"
          label="Name"
          required
          maxLength={MAX_NAME_LENGTH}
          value={form.values.name}
          onChange={form.setValue("name")}
        />
        <TextAreaField
          id="requirement-description"
          label="Description (optional)"
          maxLength={MAX_DESCRIPTION_LENGTH}
          value={form.values.description}
          onChange={form.setValue("description")}
        />
        <TextField
          id="requirement-document-type"
          label="Document type (optional)"
          maxLength={MAX_DOCUMENT_TYPE_LENGTH}
          value={form.values.documentType}
          onChange={form.setValue("documentType")}
        />
        <TextField
          id="requirement-validity-months"
          label="Validity months (optional)"
          type="number"
          value={form.values.validityMonths}
          onChange={form.setValue("validityMonths")}
        />
        <CheckboxField
          id="requirement-is-required"
          label="Required"
          checked={form.values.isRequired}
          onChange={form.setValue("isRequired")}
        />
        <button type="submit" disabled={form.pending} className={BUTTON_CLASS}>
          {form.pending ? "Creating..." : "Create requirement"}
        </button>
      </form>
    </section>
  );
}
