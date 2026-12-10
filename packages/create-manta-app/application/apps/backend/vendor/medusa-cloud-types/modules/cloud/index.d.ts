import CloudModuleService from "./service";
export declare const CLOUD_MODULE = "cloud";
declare const _default: import("@medusajs/types").ModuleExports<typeof CloudModuleService> & {
    linkable: {
        readonly cloudAnnouncementPreference: {
            id: {
                serviceName: "cloud";
                field: "cloudAnnouncementPreference";
                linkable: "cloud_announcement_preference_id";
                primaryKey: "id";
            };
            toJSON: () => {
                serviceName: "cloud";
                field: "cloudAnnouncementPreference";
                linkable: "cloud_announcement_preference_id";
                primaryKey: "id";
            };
        };
    };
};
export default _default;
