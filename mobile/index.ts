import "react-native-url-polyfill/auto"
import { registerRootComponent } from "expo"
// Defines the task that runs without the screens.
import "./src/background"
import { App } from "./src/App"

registerRootComponent(App)
