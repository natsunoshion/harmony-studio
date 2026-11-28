// Lifts the foreground subject out of an image with Apple Vision (macOS 14+).
// Usage: subject-lift <input> <output.png>
import AppKit
import CoreImage
import Vision

let args = CommandLine.arguments
guard args.count == 3 else {
  FileHandle.standardError.write("usage: subject-lift <input> <output.png>\n".data(using: .utf8)!)
  exit(2)
}
guard let source = CIImage(contentsOf: URL(fileURLWithPath: args[1])) else {
  FileHandle.standardError.write("cannot read image\n".data(using: .utf8)!)
  exit(1)
}
let request = VNGenerateForegroundInstanceMaskRequest()
let handler = VNImageRequestHandler(ciImage: source)
do {
  try handler.perform([request])
  guard let result = request.results?.first, !result.allInstances.isEmpty else {
    FileHandle.standardError.write("no subject found\n".data(using: .utf8)!)
    exit(3)
  }
  let buffer = try result.generateMaskedImage(
    ofInstances: result.allInstances, from: handler, croppedToInstancesExtent: true)
  let image = CIImage(cvPixelBuffer: buffer)
  let context = CIContext()
  guard let space = CGColorSpace(name: CGColorSpace.sRGB) else { exit(1) }
  try context.writePNGRepresentation(
    of: image, to: URL(fileURLWithPath: args[2]), format: .RGBA8, colorSpace: space)
} catch {
  FileHandle.standardError.write("\(error)\n".data(using: .utf8)!)
  exit(1)
}
