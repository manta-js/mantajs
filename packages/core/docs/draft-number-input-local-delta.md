# Local Draft quantity input fix

Core’s commerce snapshot is generated from native Medusa **2.23.1** sources, described by [their provenance](../upstream/draft-order-2.23.1.json). Embedded screens and their inputs are identified in the [generation record](../upstream/commerce-screens-2.23.1.json).

The native 2.23.1 input has no implicit maximum. The local `min-w-0` adaptation lets the numeric input shrink inside its container. Explicit maximums, minimums, steps, validation, keyboard behavior and buttons remain those of the native component.

Historical component checks do not qualify a new archive. The candidate’s integrated test must enter 123, leave the input, save, reload and read the persisted quantity; also verify an explicit maximum, input errors, keyboard behavior and desktop/mobile readability. The release receipt distinguishes this journey from a component render alone.
