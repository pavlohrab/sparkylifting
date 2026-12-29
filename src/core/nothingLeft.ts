/** A change that can't be made. The message is for the person. */
export class NothingLeft extends Error {
  constructor(message = "One set has to stay. To remove everything, delete the workout.") {
    super(message);
  }
}
