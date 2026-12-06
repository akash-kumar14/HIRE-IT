import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import { requireAuthenticatedUser } from "@/modules/auth/authorization.js";
import { cancelBooking } from "@/modules/bookings/bookings.service.js";
import { validateUuidParam } from "@/modules/bookings/bookings.validation.js";

export async function POST(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { id } = await params;
    const { user } = await requireAuthenticatedUser(request);
    const booking = await cancelBooking(user, validateUuidParam(id));

    return successResponse(booking, { requestId });
  });
}
