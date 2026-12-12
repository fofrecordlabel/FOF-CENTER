module.exports = {
  async onSuccess({ utils }) {
    if (process.env.CONTEXT !== "production") return;
    try {
      const { runOpsCycle, gmailProbe } = await import("../../lib/ops-kick.mjs");
      const probe = await gmailProbe();
      utils.status.show({
        title: "Gmail",
        summary: probe.connected
          ? `Reading ${probe.email}. ${probe.recent} inbox messages from the last 7 days.`
          : "Gmail is not connected.",
        text: probe.error || "Readonly inbox access is stored.",
      });
      let last = "The operations cycle did not answer.";
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const result = await runOpsCycle();
        if (result.status >= 200 && result.status < 300 && result.body.includes('"ok":true')) return;
        last = result.body;
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      utils.status.show({
        title: "Operations cycle",
        summary: "The first automatic run did not finish during this deploy.",
        text: last,
      });
    } catch (error) {
      utils.status.show({
        title: "Operations cycle",
        summary: "The first automatic run did not finish during this deploy.",
        text: error instanceof Error ? error.message : "The operations cycle did not start.",
      });
    }
  },
};
