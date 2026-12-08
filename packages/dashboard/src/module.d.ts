declare module "virtual:medusa/forms" {
  const formModule: import("./dashboard-app/types").FormModule
  export default formModule
}

declare module "virtual:medusa/links" {
  const linkModule: import("./dashboard-app/types").LinkModule
  export default linkModule
}

declare module "virtual:medusa/displays" {
  const displayModule: import("./dashboard-app/types").DisplayModule
  export default displayModule
}

declare module "virtual:medusa/routes" {
  const routeModule: import("./dashboard-app/types").RouteModule
  export default routeModule
}

declare module "virtual:medusa/menu-items" {
  const menuItemModule: import("./dashboard-app/types").MenuItemModule
  export default menuItemModule
}

declare module "virtual:medusa/widgets" {
  const widgetModule: import("./dashboard-app/types").WidgetModule
  export default widgetModule
}

declare module "virtual:medusa/i18n" {
  const i18nModule: import("./dashboard-app/types").I18nModule
  export default i18nModule
}

declare module "virtual:medusa/layouts" {
  const layoutModule: import("./dashboard-app/types").LayoutModule
  export default layoutModule
}

declare module "virtual:medusa/cell-renderers" {
  // Side-effect only module: registers custom cell renderers.
}

declare module "virtual:medusa/search-entities" {
  // Side-effect only module: registers custom search entities.
}
