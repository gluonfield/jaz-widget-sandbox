import bootstrap from './sandbox.html'
import { sandboxResponse } from './sandbox.js'

export default {
  fetch(request, env) {
    return sandboxResponse(request, env, bootstrap)
  },
}
