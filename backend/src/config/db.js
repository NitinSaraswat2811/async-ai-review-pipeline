const mongoose = require("mongoose");

const connectToDB = async () => {
    try {
        console.log("Connecting to database...");

        if (!process.env.MONGO_URI) {
            throw new Error("MONGO_URI is not defined in environment variables");
        }
        
        await mongoose.connect(process.env.MONGO_URI);

        console.log("Database connected successfully");

    } catch (err) {
        console.error("Database connection failed :", err);

        throw err;
    }
}

module.exports = connectToDB;