import { useMantineColorScheme } from "@mantine/core";
import { useEffect } from "react";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const dark = colorScheme === "dark";
  const label = dark ? "Activează tema luminoasă" : "Activează tema întunecată";

  useEffect(() => {
    if (colorScheme === "auto") setColorScheme("light");
  }, [colorScheme, setColorScheme]);

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute(
      "content",
      getComputedStyle(document.documentElement)
        .getPropertyValue("--surface")
        .trim(),
    );
  }, [colorScheme]);

  return (
    <button
      type="button"
      className="utility-button"
      aria-label={label}
      title={label}
      onClick={() => setColorScheme(dark ? "light" : "dark")}
    >
      {dark ? (
        <Sun aria-hidden="true" size={22} />
      ) : (
        <Moon aria-hidden="true" size={22} />
      )}
    </button>
  );
}
