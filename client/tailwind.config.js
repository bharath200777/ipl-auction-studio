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
          950: "#000000",
          900: "#0a0a0a",
          850: "#141414",
          800: "#1f1f1f",
        },
        brass: {
          300: "#ffffff",
          400: "#f5f5f5",
          500: "#d4d4d4",
        },
      },
    },
  },
  plugins: [],
};
