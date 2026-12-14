// swift-tools-version: 6.2
import PackageDescription

let isolation: [SwiftSetting] = [.defaultIsolation(MainActor.self)]

let package = Package(
	name: "CentfoxKit",
	defaultLocalization: "en",
	platforms: [.iOS(.v26), .macOS(.v26)],
	products: [
		.library(name: "CentfoxKit", targets: ["CentfoxKit"]),
	],
	targets: [
		.target(name: "CentfoxKit", resources: [.process("Resources")], swiftSettings: isolation, linkerSettings: [.linkedLibrary("sqlite3")]),
		.testTarget(name: "CentfoxKitTests", dependencies: ["CentfoxKit"], swiftSettings: isolation),
	]
)
