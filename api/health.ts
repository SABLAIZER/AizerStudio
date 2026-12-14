import { handleHealth, type StudioRequest, type StudioResponse } from '../server/studioHandlers.js';

export default async function handler(req: StudioRequest, res: StudioResponse) {
  return handleHealth(req, res);
}
