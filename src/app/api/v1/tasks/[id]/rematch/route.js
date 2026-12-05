import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import { requireVerifiedCustomer } from "@/modules/auth/authorization.js";
import { rematchTask } from "@/modules/matching/rematch.service.js";
import { validateUuidParam } from "@/modules/tasks/task-transitions.validation.js";

export async function POST(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireVerifiedCustomer(request);
    const { id } = await params;
    const result = await rematchTask(user, validateUuidParam(id), {
      requestId,
    });

    return successResponse(result, { requestId });
  });
}
