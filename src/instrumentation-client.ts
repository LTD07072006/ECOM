import { config } from "zod/v4/core";

// Production CSP forbids eval. Skip Zod's Function probe before hydration.
config({ jitless: true });
