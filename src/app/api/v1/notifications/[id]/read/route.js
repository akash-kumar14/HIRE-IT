import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import { requireAuthenticatedUser } from "@/modules/auth/authorization.js";
import { markNotificationRead } from "@/modules/notifications/notifications.service.js";
import { validateUuidParam } from "@/modules/notifications/notifications.validation.js";

export async function POST(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    const { id } = await params;
    const notification = await markNotificationRead(
      user,
      validateUuidParam(id),
    );

    return successResponse(notification, { requestId });
  });
}
