import { apiRouter } from './worker-api.js';

export default {
  fetch(request, env) {
    if (new URL(request.url).pathname.startsWith('/api/')) {
      return apiRouter(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
