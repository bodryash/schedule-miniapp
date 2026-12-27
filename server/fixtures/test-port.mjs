// Each server binds to a free port atomically, even under parallel test runners.
// A health check against a random fixed port can succeed on another test's DB.
export function testServerPort(child) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      fail("startup timeout");
    }, 15000);
    const cleanup = () => {
      clearTimeout(timer);
      child.off("exit", fail);
      child.off("error", fail);
      child.off("message", ready);
    };
    function fail(reason) {
      cleanup();
      reject(new Error("Test server failed to start: " + reason));
    }
    function ready({ready: port}) {
      if (Number.isInteger(port) && port > 0) {
        cleanup();
        resolve(port);
      }
    }
    child.on("message", ready);
    child.once("exit", fail);
    child.once("error", fail);
  });
}
