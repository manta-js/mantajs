// The native Draft host is also consumed by optional plugins through this
// public source export. Keep it external during Medusa's Admin library build
// so header registration and document slots share a single React context.
export default {
  build: {
    rolldownOptions: {
      external: ["@mantajs/core/admin-draft-host"],
    },
  },
};
