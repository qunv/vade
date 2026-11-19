import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// Full-suite runs share CPU across jsdom workers; the 1s default is too tight for multi-step flows.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => cleanup());
