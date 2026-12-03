"use client";
// Icons ship with the app, so buttons never show up empty while (or when) the Iconify API can't be reached.
// To add an icon: put its "solar:*" name in a component and add its SVG body to solar-icons.json
// (from the @iconify-json/solar package).
import { addCollection, Icon } from "@iconify/react";
import solar from "./solar-icons.json";

addCollection(solar as Parameters<typeof addCollection>[0]);

export { Icon as Iconify };
