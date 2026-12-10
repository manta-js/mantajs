// Adapted from Medusa create-medusa-app v2.23.1. Copyright (c) Medusa.
// MIT license and exact upstream sources are retained under upstream/.
import path from 'node:path';
export function getBackendDirectory(projectDirectory) { return path.join(projectDirectory,'apps','backend'); }
export function getStorefrontDirectory(projectDirectory) { return path.join(projectDirectory,'apps','storefront'); }
