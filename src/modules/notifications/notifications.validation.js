import {
  parsePagination,
  validateUuidParam,
} from "@/modules/categories/catalog.validation.js";

export function validateNotificationListQuery(params = {}) {
  return parsePagination(params);
}

export { validateUuidParam };
