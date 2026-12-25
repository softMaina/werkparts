export default {
  skipTrailingSlashRedirect: true,
  poweredByHeader: false,
  devIndicators: false,
  async redirects() {
    return [
      { source: "/account.html", destination: "/account/", permanent: false },
    ];
  },
};
