import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import { MantineProvider, createTheme } from "@mantine/core";
import "@mantine/core/styles.css";
import "../style.css";
const theme = createTheme({
  fontFamily: "Inter, system-ui, sans-serif",
  primaryColor: "teal",
  defaultRadius: "md",
  components: {
    Button: { defaultProps: { size: "lg" } },
    TextInput: { defaultProps: { size: "lg" } },
    Select: { defaultProps: { size: "lg" } },
  },
});
export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Indexel" },
      { name: "theme-color", content: "#123b33" },
    ],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/icon-192.png" },
      { rel: "apple-touch-icon", href: "/icon-192.png" },
    ],
  }),
  component: () => (
    <html lang="ro">
      <head>
        <HeadContent />
      </head>
      <body>
        <MantineProvider theme={theme}>
          <Outlet />
        </MantineProvider>
        <Scripts />
      </body>
    </html>
  ),
});
