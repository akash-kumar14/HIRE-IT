import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import { requireAuthenticatedUser } from "@/modules/auth/authorization.js";
import { getTaskMatches } from "@/modules/matching/rematch.service.js";
import { validateUuidParam } from "@/modules/tasks/task-transitions.validation.js";

export async function GET(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    const { id } = await params;
    const matches = await getTaskMatches(user, validateUuidParam(id));

    return successResponse(matches, { requestId });
  });
}
