import { ICachingModuleService, Logger } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { CloudAnnouncement, CloudAnnouncementType, CloudPluginOptions } from "../../types";
export declare const DEFAULT_CLOUD_API_URL = "https://api.prod.medusajs.cloud";
export declare const CLOUD_DASHBOARD_URL = "https://cloud.medusajs.com";
export declare const CLOUD_SIGNUP_URL = "https://cloud.medusajs.com/signup?utm_source=medusa_admin&utm_medium=announcement&utm_campaign=cloud_signup";
export declare const ANNOUNCEMENTS_LIMIT = 50;
export declare const ANNOUNCEMENTS_CACHE_TTL: number;
export declare const ANNOUNCEMENTS_CACHE_TAG = "MedusaCloudAnnouncements";
type RawAnnouncement = {
    id: string;
    title: string;
    subtitle?: string;
    content?: string | null;
    image_url?: string;
    type?: CloudAnnouncementType;
    link_url?: string;
    admin_path?: string | null;
    published_at?: string;
};
type InjectedDependencies = {
    [ContainerRegistrationKeys.LOGGER]: Logger;
    [Modules.CACHING]?: ICachingModuleService;
};
declare const CloudModuleService_base: import("@medusajs/framework/utils").MedusaServiceReturnType<import("@medusajs/framework/utils").ModelConfigurationsToConfigTemplate<{
    readonly CloudAnnouncementPreference: import("@medusajs/framework/utils").DmlEntity<import("@medusajs/framework/utils").DMLEntitySchemaBuilder<{
        id: import("@medusajs/framework/utils").PrimaryKeyModifier<string, import("@medusajs/framework/utils").IdProperty>;
        security: import("@medusajs/framework/utils").BooleanProperty;
        feature: import("@medusajs/framework/utils").BooleanProperty;
        cloud: import("@medusajs/framework/utils").BooleanProperty;
    }>, "cloud_announcement_preference">;
}>>;
export default class CloudModuleService extends CloudModuleService_base {
    protected readonly container_: InjectedDependencies;
    protected readonly options_: CloudPluginOptions;
    constructor(container: InjectedDependencies, options?: CloudPluginOptions);
    /**
     * Lists the announcements of every type that are published, leaving out
     * those scheduled for a later date. Only the types of the categories
     * enabled in the team's announcement preferences are listed.
     */
    listAnnouncements(): Promise<CloudAnnouncement[]>;
    protected toAnnouncement_(raw: RawAnnouncement): CloudAnnouncement;
    /**
     * Returns the link as is when it's an `http(s)` URL. A path, such as `/settings`,
     * points to the Medusa Cloud dashboard of the organization, or to the Medusa
     * Cloud sign-up page when the organization isn't known.
     */
    protected toLinkUrl_(value?: string | null): string | null;
    protected isHttpUrl_(value?: string | null): value is string;
    /**
     * Fetches the latest published announcements from the Medusa Cloud API.
     * Results are cached with the Caching Module when it's registered, so admin
     * page loads don't each hit the Cloud API.
     */
    protected fetchAnnouncements_(types: CloudAnnouncementType[]): Promise<RawAnnouncement[]>;
    /**
     * Sends a `GET` request to the Medusa Cloud API and returns the parsed JSON body.
     * Throws when the request times out or the API responds with an error status.
     */
    private request_;
}
export {};
