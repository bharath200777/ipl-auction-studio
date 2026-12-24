/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Outfit"', "system-ui", "sans-serif"],
        sans: ['"Plus Jakarta Sans"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      colors: {
        stadium: {
          950: "#07090f",
          900: "#0c1019",
          850: "#111724",
          800: "#171f30",
        },
        brass: {
          300: "#e8cb88",
          400: "#d4a64a",
          500: "#b8892f",
        },
      },
    },
  },
  plugins: [],
};
