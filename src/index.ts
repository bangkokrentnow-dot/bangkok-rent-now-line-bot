import { createApp } from "./app.js";

const app = createApp();
const port = Number(process.env.PORT || 3000);
app.listen(port, "0.0.0.0", () => {
  console.log(`Bangkok Rent Now LINE bot listening on ${port}`);
});

const engine = app.locals.engine as { sweep: () => Promise<unknown> };
setInterval(() => {
  void engine.sweep();
}, 30_000).unref();
