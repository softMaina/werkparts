package ke.werkparts;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** Stateless interview fixture. No money moves and no payment credentials are accepted. */
@SpringBootApplication
@RestController
public class Simulator {
    public static void main(String[] args) {
        SpringApplication.run(Simulator.class, args);
    }

    record Attempt(String key, long amount, boolean decline) {}
    record Receipt(String receipt) {}

    @PostMapping("/simulate")
    ResponseEntity<Receipt> simulate(@RequestBody Attempt attempt) {
        if (attempt.amount() < 1 || attempt.key() == null || !attempt.key().matches("[0-9a-f]{64}")) {
            return ResponseEntity.badRequest().build();
        }
        if (attempt.decline()) {
            return ResponseEntity.status(422).build();
        }
        return ResponseEntity.ok(new Receipt("DEMO-" + attempt.key().substring(0, 12)));
    }
}
