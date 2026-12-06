import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import { requireAuthenticatedUser } from "@/modules/auth/authorization.js";
import { listNotifications } from "@/modules/notifications/notifications.service.js";
import { validateNotificationListQuery } from "@/modules/notifications/notifications.validation.js";

export async function GET(request) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    const pagination = validateNotificationListQuery(request.nextUrl.searchParams);
    const result = await listNotifications(user, pagination);

    return successResponse(
      { items: result.items, unreadCount: result.unreadCount },
      {
        requestId,
        meta: { pagination: { ...pagination, total: result.total } },
      },
    );
  });
}
