interface LaunchQueue {
  setConsumer(consumer: (launch: { readonly targetURL?: string }) => void): void;
}

/**
 * The browser hands links to the installed app over to its open window, see `launch_handler`
 * in the manifest. The window stays where it is unless `open` finds something to go to,
 * because the icon launches the app too and must not end a game.
 */
export function listenForLaunches(open: (link: string) => void): void {
  const { launchQueue } = window as { launchQueue?: LaunchQueue };
  const since = performance.now();
  launchQueue?.setConsumer(({ targetURL }) => {
    // What comes at once is the launch that opened this window, repeated after a reload. The page is there already.
    if (targetURL && performance.now() - since > 1_000) open(targetURL);
  });
}
