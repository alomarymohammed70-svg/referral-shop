export interface JobRunner {
  start(): void;
  stop(): Promise<void>;
}

export function createJobRunner(): JobRunner {
  let timer: NodeJS.Timeout | undefined;

  return {
    start() {
      console.log(
        'Referral Shop worker ready; no business jobs are registered in foundation stage.',
      );
      timer = setInterval(() => undefined, 30_000);
    },
    async stop() {
      if (timer) clearInterval(timer);
    },
  };
}
