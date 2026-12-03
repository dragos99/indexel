import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import { ColorSchemeScript, MantineProvider, createTheme } from "@mantine/core";
import "@mantine/core/styles.css";
import "../style.css";
const theme = createTheme({
  fontFamily: "Inter, system-ui, sans-serif",
  colors: {
    evergreen: [
      "#e6f7f1",
      "#cceee1",
      "#9adac1",
      "#69c6a5",
      "#46b28e",
      "#249673",
      "#147d61",
      "#0c6c54",
      "#0b5947",
      "#084535",
    ],
  },
  primaryColor: "evergreen",
  primaryShade: { light: 7, dark: 7 },
  defaultRadius: "md",
  components: {
    Button: { defaultProps: { size: "lg" } },
    TextInput: { defaultProps: { size: "lg" } },
    NativeSelect: { defaultProps: { size: "lg" } },
  },
});
export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Indexel" },
      { name: "theme-color", content: "#ffffff" },
    ],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/icon-192.png" },
      { rel: "apple-touch-icon", href: "/icon-192.png" },
    ],
  }),
  component: () => (
    <html lang="ro" suppressHydrationWarning>
      <head>
        <HeadContent />
        <ColorSchemeScript defaultColorScheme="light" />
      </head>
      <body>
        <MantineProvider theme={theme} defaultColorScheme="light">
          <Outlet />
        </MantineProvider>
        <Scripts />
      </body>
    </html>
  ),
});
