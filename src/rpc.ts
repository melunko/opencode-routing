import { Rpc } from "@opencode/plugin/rpc"
/** How the terminal half talks to the server half. A "pattern" in these schemas makes every call fail, so check such values in code. */
export const ModRPC = Rpc.define({
  id: "opencode-routing",
  methods: {
    settings: {
      input: { type: "object", properties: { change: { type: "object" } }, additionalProperties: false },
      output: { type: "object", properties: { settings: { type: "object" } }, required: ["settings"], additionalProperties: false },
      errors: { operation_failed: { type: "object" } },
    },
  },
  events: {},
})
