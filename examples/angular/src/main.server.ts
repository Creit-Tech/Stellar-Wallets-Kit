import { bootstrapApplication, type BootstrapContext } from "@angular/platform-browser";
import { AppComponent } from "./app/app.component.js";
import { appConfig } from "./app/app.config.js";

/** Server/prerender entry. Browser-only kit mounts are no-ops on this path. */
export default function bootstrap(context: BootstrapContext) {
  return bootstrapApplication(AppComponent, appConfig, context);
}
