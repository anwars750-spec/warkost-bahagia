const buildSHA = process.env.WARKOST_BUILD_SHA || "";
if (buildSHA && !/^[a-f0-9]{40}$/.test(buildSHA))
  throw new Error("WARKOST_BUILD_SHA must be a full commit SHA");

export default {
  deploymentId: buildSHA || undefined,
  async headers() {
    return [
      ...(buildSHA
        ? [
            {
              source: "/:path*",
              headers: [{ key: "X-Warkost-Release", value: buildSHA }],
            },
          ]
        : []),
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
  outputFileTracingIncludes: { "/api/location/autocomplete": ["./lib/local-area-index.sqlite"] },
  outputFileTracingExcludes: { "/*": ["./data/**", "./backups/**"] },
};
