import mongoose from "mongoose";
import bcrypt from "bcryptjs";
const userSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  password: {
    type: String,
    required: true,
    minlength: 6,
  },
  name: {
    type: String,
    required: true,
  },
  isVerified: {
    type: Boolean,
    default: false,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  role: {
    type: String,
    default: "user",
    enum: ["user", "admin"],
  },
  address: {
    state: {
      type: String,
    },
    city: {
      type: String,
    },
    pincode: {
      type: String,
    },
    homeAddress: {
      type: String,
    },
  },
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  const a = await bcrypt.compare(candidatePassword, this.password);
  console.log("Comparing passwords:", candidatePassword, this.password, a);
  return a;
};

const User = mongoose.model("User", userSchema);
export default User;
