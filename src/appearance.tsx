import {
  Menu,
  useComputedColorScheme,
  useMantineColorScheme,
} from "@mantine/core";
import { useEffect } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

const modes = [
  { value: "auto", label: "După dispozitiv", Icon: Monitor },
  { value: "light", label: "Luminoasă", Icon: Sun },
  { value: "dark", label: "Întunecată", Icon: Moon },
] as const;

export function AppearanceMenu() {
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const effective = useComputedColorScheme("light");

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute(
      "content",
      getComputedStyle(document.documentElement)
        .getPropertyValue("--surface")
        .trim(),
    );
  }, [effective]);

  return (
    <Menu position="bottom-end" width={240} shadow="md" radius="md">
      <Menu.Target>
        <button
          type="button"
          className="utility-button"
          aria-label="Alege tema"
          title="Alege tema"
        >
          <Sun aria-hidden="true" size={22} className="mantine-dark-hidden" />
          <Moon aria-hidden="true" size={22} className="mantine-light-hidden" />
        </button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>Aspect</Menu.Label>
        <Menu.RadioGroup value={colorScheme}>
          {modes.map(({ value, label, Icon }) => (
            <Menu.RadioItem
              key={value}
              value={value}
              closeMenuOnClick
              onChange={() => setColorScheme(value)}
              rightSection={<Icon size={18} aria-hidden="true" />}
            >
              {label}
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
      </Menu.Dropdown>
    </Menu>
  );
}
