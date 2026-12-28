import * as SecureStore from "expo-secure-store"
import type { Api } from "./client"

const serverKey = "releases.server"
const signedOutKey = "releases.signedOut"

export async function savedServer() {
  const origin = await SecureStore.getItemAsync(serverKey)
  const signedOut = await SecureStore.getItemAsync(signedOutKey)
  return { origin, signedOut }
}

export async function rememberLogin(origin: string) {
  await SecureStore.setItemAsync(serverKey, origin)
  await SecureStore.deleteItemAsync(signedOutKey)
}

export async function signOut(api: Api) {
  await api.logout()
  // iOS may still have the old cookie on disk if the app immediately terminates.
  await SecureStore.setItemAsync(signedOutKey, "true")
}
