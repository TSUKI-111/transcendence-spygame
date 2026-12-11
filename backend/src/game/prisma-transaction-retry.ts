function isRecord(value: unknown): value is Record<string, unknown>
{
	return value !== null && typeof value === "object";
}

function isTransactionConflict(error: unknown): boolean
{
	if (!isRecord(error))
	{
		return false;
	}

	if (error.code === "P2034")
	{
		return true;
	}

	if (error.code !== "P2010" || !isRecord(error.meta))
	{
		return false;
	}

	const meta = error.meta;

	// Handle the existing raw SQL error format
	if (meta.code === "40001" || meta.code === "40P01")
	{
		return true;
	}

	// Handle errors returned by the PostgreSQL driver adapter
	const adapterError = meta.driverAdapterError;

	if (!isRecord(adapterError) || !isRecord(adapterError.cause))
	{
		return false;
	}

	const originalCode = adapterError.cause.originalCode;

	return originalCode === "40001" || originalCode === "40P01";
}

export async function retryOnTransactionConflict<T>(operation: () => Promise<T>, maxAttempts: number = 3): Promise<T>
{
	if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1)
	{
		throw new Error("INVALID_RETRY_COUNT");
	}

	for (let attempt = 1; attempt <= maxAttempts; attempt++)
	{
		try
		{
			return await operation();
		}
		catch (error)
		{
			const isConflict = isTransactionConflict(error);

			// Don't retry other errors or retry forever
			if (!isConflict || attempt === maxAttempts)
			{
				throw error;
			}

			// Small delay before trying again
			await new Promise<void>(resolve => setTimeout(resolve, 10 * attempt));
		}
	}

	throw new Error("TRANSACTION_RETRY_FAILED");
}
