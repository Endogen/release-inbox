/** Checks in the background exist on Android only, see background.android.ts. */

import type { AlertSettings } from "./news"
import type { Api, Release } from "./client"

export const supported: boolean = false

// One object, as React compares it to notice changes.
const off: AlertSettings = { enabled: false, checkedAt: null, error: null, signedOut: false }
export const alertSettings = () => off

export const subscribe = (_listener: () => void) => () => {}
export const allowed = () => false
export const showTest = () => {}
export const setAlerts = async (_enabled: boolean) => {}
export const resume = async () => {}
export const rememberInbox = async (_releases: Release[], _whole: boolean) => {}
export const rememberSnoozes = async (_api: Api) => {}
export const endCheck = () => {}
export const forget = async () => {}

/** Calls ``open`` with the release of an opened notification, or null for the inbox. */
export const onOpened = (_open: (release: number | null) => void) => () => {}
