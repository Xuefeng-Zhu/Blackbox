/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as callState from "../callState.js";
import type * as daytona from "../daytona.js";
import type * as demoAsk from "../demoAsk.js";
import type * as demoQuota from "../demoQuota.js";
import type * as demoTriage from "../demoTriage.js";
import type * as demoVoice from "../demoVoice.js";
import type * as http from "../http.js";
import type * as incidents from "../incidents.js";
import type * as investigate from "../investigate.js";
import type * as liveVoice from "../liveVoice.js";
import type * as permissions from "../permissions.js";
import type * as phone from "../phone.js";
import type * as replays from "../replays.js";
import type * as teamCases from "../teamCases.js";
import type * as voice from "../voice.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  callState: typeof callState;
  daytona: typeof daytona;
  demoAsk: typeof demoAsk;
  demoQuota: typeof demoQuota;
  demoTriage: typeof demoTriage;
  demoVoice: typeof demoVoice;
  http: typeof http;
  incidents: typeof incidents;
  investigate: typeof investigate;
  liveVoice: typeof liveVoice;
  permissions: typeof permissions;
  phone: typeof phone;
  replays: typeof replays;
  teamCases: typeof teamCases;
  voice: typeof voice;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
