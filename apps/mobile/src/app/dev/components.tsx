import React from "react";
import { Redirect } from "expo-router";
import { ComponentsGalleryScreen } from "@/features/dev/components-gallery-screen";

export default function ComponentsGalleryRoute(): React.JSX.Element {
  if (!__DEV__) {
    return <Redirect href="/" />;
  }
  return <ComponentsGalleryScreen />;
}
