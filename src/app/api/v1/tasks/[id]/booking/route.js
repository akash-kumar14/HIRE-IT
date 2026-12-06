import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import {
  requireAuthenticatedUser,
  requireVerifiedCustomer,
} from "@/modules/auth/authorization.js";
import {
  createBookingForTask,
  getTaskBooking,
} from "@/modules/bookings/bookings.service.js";
import {
  readJsonBody,
  validateBookingCreate,
  validateUuidParam,
} from "@/modules/bookings/bookings.validation.js";

export async function GET(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { id } = await params;
    const { user } = await requireAuthenticatedUser(request);
    const booking = await getTaskBooking(user, validateUuidParam(id));

    return successResponse(booking, { requestId });
  });
}

export async function POST(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { id } = await params;
    const { user } = await requireVerifiedCustomer(request);
    const input = validateBookingCreate(await readJsonBody(request));
    const booking = await createBookingForTask(user, validateUuidParam(id), input);

    return successResponse(booking, { status: 201, requestId });
  });
}
