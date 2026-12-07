export default {
  content: ["./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        core: "var(--core)",
        carbon: "var(--carbon)",
        accent: "var(--accent)",
        gunmetal: "var(--gunmetal)",
        "digital-white": "var(--digital-white)",
      },
      fontFamily: {
        display: ["var(--font-display)", "Eurostile", '"Bank Gothic"', "sans-serif"],
        body: ["var(--font-body)", "Montserrat", "system-ui", "sans-serif"],
      },
    },
  },
};
