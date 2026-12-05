import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import { requireAuthenticatedUser } from "@/modules/auth/authorization.js";
import { createOwnAvailabilityException } from "@/modules/providers/provider-settings.service.js";
import {
  readJsonBody,
  validateAvailabilityExceptionCreate,
} from "@/modules/providers/provider-settings.validation.js";

export async function POST(request) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    const input = validateAvailabilityExceptionCreate(
      await readJsonBody(request),
    );
    const exception = await createOwnAvailabilityException(user, input);

    return successResponse(exception, { status: 201, requestId });
  });
}
