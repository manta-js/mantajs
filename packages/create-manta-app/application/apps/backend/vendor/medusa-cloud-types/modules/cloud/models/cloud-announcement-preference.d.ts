declare const AnnouncementPreference: import("@medusajs/framework/utils").DmlEntity<import("@medusajs/framework/utils").DMLEntitySchemaBuilder<{
    id: import("@medusajs/framework/utils").PrimaryKeyModifier<string, import("@medusajs/framework/utils").IdProperty>;
    security: import("@medusajs/framework/utils").BooleanProperty;
    feature: import("@medusajs/framework/utils").BooleanProperty;
    cloud: import("@medusajs/framework/utils").BooleanProperty;
}>, "cloud_announcement_preference">;
export default AnnouncementPreference;
