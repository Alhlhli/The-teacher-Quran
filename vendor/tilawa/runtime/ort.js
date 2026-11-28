export async function ortBackend(ort, model, name, options = {}) {
    const session = await ort.InferenceSession.create(model, { graphOptimizationLevel: "all", ...options });
    return {
        name,
        async run(feeds) {
            const input = {};
            for (const [k, t] of Object.entries(feeds))
                input[k] = new ort.Tensor(t.type, t.data, t.dims);
            const out = await session.run(input);
            const res = {};
            for (const [k, t] of Object.entries(out))
                res[k] = { type: t.type, data: t.data, dims: t.dims };
            return res;
        },
        async release() {
            await session.release?.();
        },
    };
}
