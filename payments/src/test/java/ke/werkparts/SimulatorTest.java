package ke.werkparts;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;

class SimulatorTest {
    private final Simulator provider = new Simulator();
    private final String key = "ab".repeat(32);

    @Test void retriesUseTheSameReceipt() {
        var tx = new Simulator.Attempt(key, 1250, false);
        var receipt = provider.simulate(tx).getBody();
        assertEquals("DEMO-abababababab", receipt.receipt());
        assertEquals(receipt, provider.simulate(tx).getBody());
    }

    @Test void declinesAreDistinguishableFromBadInput() {
        assertEquals(422, provider.simulate(new Simulator.Attempt(key, 1, true)).getStatusCode().value());
        assertEquals(400, provider.simulate(new Simulator.Attempt(key, 0, false)).getStatusCode().value());
        assertEquals(400, provider.simulate(new Simulator.Attempt("", 1, false)).getStatusCode().value());
    }
}
