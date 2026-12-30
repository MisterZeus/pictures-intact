// The other thread for files.js.

import { encode } from "./png.js";

onmessage = ({ data: { id, picture, options } }) => {
  const made = encode(picture, options);
  made.pieces = Uint32Array.from(made.pieces);  // much quicker to send than an ordinary list
  postMessage({ id, made }, [made.pieces.buffer, made.rows.buffer, made.file.buffer]);
};
