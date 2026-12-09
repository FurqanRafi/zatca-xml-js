import { PostgresStorage } from "./postgres.storage";
import { IStorage } from "./storage.interface";

export const storage: IStorage = new PostgresStorage();
