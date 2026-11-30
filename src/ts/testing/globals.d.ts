// SPDX-FileCopyrightText: Rajesh Panicker
// SPDX-License-Identifier: CC-BY-NC-SA-4.0

// Only test builds install this namespace. Production has no inspection API.
interface Window {
  readonly rvsimTest?: typeof import('./api').testApi;
}
