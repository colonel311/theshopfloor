import { credit, debit } from "../src/sim/ledger";
import { centsToUnits, unitsToCents } from "../src/sim/money";

// @ts-expect-error plain number is not Units
debit("cash", 100);

// @ts-expect-error plain number is not Units
credit("cash", 100);

// @ts-expect-error plain number is not Cents
centsToUnits(100);

// @ts-expect-error plain number is not Units
unitsToCents(100);