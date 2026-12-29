// What this page calls PNG's five guesses, in the order that files number them.

export const GUESSES = ["No guess", "Left", "Above", "Average", "Closest"];
export const LEGEND = `<p class="legend">${GUESSES.map((name, way) => `<span><span class="key guess-${way}"></span>${name}</span>`).join(" ")}</p>`;
