// Only test builds install this namespace. Production has no inspection API.
interface Window {
  readonly rvsimTest?: typeof import('./api').testApi;
}
